'use client';

import { useState, useEffect } from 'react';
import { Modal, Form, Button, Alert, Spinner, Row, Col, Card } from 'react-bootstrap';

// Type definitions - these should come from @olgulve/shared/types but there's a build issue
interface CreateQAEntryDto {
  date: Date;
  areaCompleted: string;
  description: string;
  notes: string;
  projectId: string;
  completionPercentage: number;
  materialUsage: CreateQAMaterialUsageDto[];
}

interface Project {
  id: string;
  name: string;
  description?: string;
  status: string;
}

interface PricebookItem {
  id: string;
  itemNumber: string;
  name: string;
  description: string;
  unit: string;
  unitPrice: number;
  basePrice?: string;
  category?: string;
  sku?: string;
}

interface CreateQAMaterialUsageDto {
  pricebookItemId: string;
  quantity: number;
  unitOfMeasure?: string;
  actualCost?: string;
  notes?: string;
}

interface NewQAEntryModalProps {
  show: boolean;
  onHide: () => void;
  onSuccess: () => void;
  defaultProjectId?: string;
}

export function NewQAEntryModal({ show, onHide, onSuccess, defaultProjectId }: NewQAEntryModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [pricebookItems, setPricebookItems] = useState<PricebookItem[]>([]);
  
  const [formData, setFormData] = useState<CreateQAEntryDto>({
    date: new Date(),
    areaCompleted: '',
    description: '',
    notes: '',
    projectId: '',
    completionPercentage: 0,
    materialUsage: []
  });

  // Initialize form when modal opens
  useEffect(() => {
    if (show) {
      loadProjects();
      loadPricebookItems();
      
      // Reset form with defaults
      const today = new Date();
      today.setHours(12, 0, 0, 0); // Set to noon to avoid timezone issues
      
      setFormData({
        date: today,
        areaCompleted: '',
        description: '',
        notes: '',
        projectId: defaultProjectId || '',
        completionPercentage: 0,
        materialUsage: []
      });
      setError(null);
    }
  }, [show, defaultProjectId]);

  const loadProjects = async () => {
    try {
      const response = await fetch('/api/proxy/projects');
      if (!response.ok) return;
      
      const data = await response.json();
      setProjects(data.projects || []);
    } catch (err) {
      console.error('Error loading projects:', err);
    }
  };

  const loadPricebookItems = async () => {
    try {
      const response = await fetch('/api/proxy/pricebook?isActive=true&limit=500');
      if (!response.ok) return;
      
      const data = await response.json();
      setPricebookItems(data.items || []);
    } catch (err) {
      console.error('Error loading pricebook items:', err);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.projectId) {
      setError('Please select a project');
      return;
    }

    if (!formData.areaCompleted.trim()) {
      setError('Please specify the area completed');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Format the data for submission
      const submitData = {
        ...formData,
        date: formData.date.toISOString()
      };

      const response = await fetch('/api/proxy/qa/entries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(submitData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to create QA entry');
      }

      onSuccess();
    } catch (err) {
      console.error('Create QA entry error:', err);
      setError(err instanceof Error ? err.message : 'Failed to create QA entry');
    } finally {
      setLoading(false);
    }
  };

  const addMaterialUsage = () => {
    setFormData(prev => ({
      ...prev,
      materialUsage: [
        ...prev.materialUsage,
        {
          pricebookItemId: '',
          quantity: 1,
          unitOfMeasure: '',
          notes: '',
          actualCost: undefined
        }
      ]
    }));
  };

  const removeMaterialUsage = (index: number) => {
    setFormData(prev => ({
      ...prev,
      materialUsage: prev.materialUsage.filter((_, i) => i !== index)
    }));
  };

  const updateMaterialUsage = (index: number, updates: Partial<CreateQAMaterialUsageDto>) => {
    setFormData(prev => ({
      ...prev,
      materialUsage: prev.materialUsage.map((material, i) => 
        i === index ? { ...material, ...updates } : material
      )
    }));
  };

  const handlePricebookItemSelect = (index: number, itemId: string) => {
    const item = pricebookItems.find(i => i.id === itemId);
    updateMaterialUsage(index, {
      pricebookItemId: itemId,
      unitOfMeasure: item?.unit || '',
      actualCost: item?.basePrice || undefined
    });
  };

  return (
    <Modal show={show} onHide={onHide} size="lg" centered>
      <Modal.Header closeButton>
        <Modal.Title>Create New QA Entry</Modal.Title>
      </Modal.Header>

      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          {error && (
            <Alert variant="danger" className="mb-3">
              {error}
            </Alert>
          )}

          {/* Basic Information */}
          <Card className="mb-4">
            <Card.Header>
              <h6 className="mb-0">Basic Information</h6>
            </Card.Header>
            <Card.Body>
              <Row>
                <Col md={6}>
                  <Form.Group className="mb-3">
                    <Form.Label>Project *</Form.Label>
                    <Form.Select
                      value={formData.projectId}
                      onChange={(e) => setFormData(prev => ({ 
                        ...prev, 
                        projectId: e.target.value 
                      }))}
                      required
                    >
                      <option value="">Select a project...</option>
                      {projects.map(project => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </Form.Select>
                  </Form.Group>
                </Col>
                <Col md={6}>
                  <Form.Group className="mb-3">
                    <Form.Label>Date *</Form.Label>
                    <Form.Control
                      type="date"
                      value={formData.date.toISOString().split('T')[0]}
                      onChange={(e) => setFormData(prev => ({ 
                        ...prev, 
                        date: new Date(e.target.value + 'T12:00:00') 
                      }))}
                      required
                    />
                  </Form.Group>
                </Col>
              </Row>

              <Form.Group className="mb-3">
                <Form.Label>Area Completed *</Form.Label>
                <Form.Control
                  type="text"
                  value={formData.areaCompleted}
                  onChange={(e) => setFormData(prev => ({ 
                    ...prev, 
                    areaCompleted: e.target.value 
                  }))}
                  placeholder="e.g., Kitchen flooring, Bathroom tiles, Living room..."
                  required
                />
              </Form.Group>

              <Form.Group className="mb-3">
                <Form.Label>Completion Percentage</Form.Label>
                <div className="d-flex align-items-center gap-3">
                  <Form.Range
                    min={0}
                    max={100}
                    value={formData.completionPercentage}
                    onChange={(e) => setFormData(prev => ({ 
                      ...prev, 
                      completionPercentage: parseInt(e.target.value) 
                    }))}
                    className="flex-grow-1"
                  />
                  <div className="badge bg-primary" style={{ minWidth: '60px' }}>
                    {formData.completionPercentage}%
                  </div>
                </div>
              </Form.Group>

              <Form.Group className="mb-3">
                <Form.Label>Description</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ 
                    ...prev, 
                    description: e.target.value 
                  }))}
                  placeholder="Brief description of the work completed..."
                />
              </Form.Group>

              <Form.Group className="mb-0">
                <Form.Label>Notes</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  value={formData.notes}
                  onChange={(e) => setFormData(prev => ({ 
                    ...prev, 
                    notes: e.target.value 
                  }))}
                  placeholder="Additional notes, issues encountered, etc..."
                />
              </Form.Group>
            </Card.Body>
          </Card>

          {/* Material Usage */}
          <Card>
            <Card.Header>
              <div className="d-flex justify-content-between align-items-center">
                <h6 className="mb-0">Material Usage (Optional)</h6>
                <Button variant="outline-primary" size="sm" onClick={addMaterialUsage}>
                  <i className="bi bi-plus-circle me-2"></i>
                  Add Material
                </Button>
              </div>
            </Card.Header>
            <Card.Body>
              {formData.materialUsage.length === 0 ? (
                <div className="text-center py-3 text-muted">
                  <i className="bi bi-box display-6"></i>
                  <p className="mb-0 mt-2">No materials added yet</p>
                  <small>Click "Add Material" to track material usage</small>
                </div>
              ) : (
                <div className="space-y-3">
                  {formData.materialUsage.map((material, index) => (
                    <div key={index} className="border rounded p-3 mb-3">
                      <div className="d-flex justify-content-between align-items-start mb-3">
                        <h6 className="mb-0">Material #{index + 1}</h6>
                        <Button
                          variant="outline-danger"
                          size="sm"
                          onClick={() => removeMaterialUsage(index)}
                        >
                          <i className="bi bi-trash"></i>
                        </Button>
                      </div>

                      <Row>
                        <Col md={12}>
                          <Form.Group className="mb-3">
                            <Form.Label>Pricebook Item (Optional)</Form.Label>
                            <Form.Select
                              value={material.pricebookItemId}
                              onChange={(e) => handlePricebookItemSelect(index, e.target.value)}
                            >
                              <option value="">Select from pricebook...</option>
                              {pricebookItems.map(item => (
                                <option key={item.id} value={item.id}>
                                  {item.name} - {item.sku} ({item.unit})
                                </option>
                              ))}
                            </Form.Select>
                          </Form.Group>
                        </Col>
                      </Row>

                      <Row>
                        <Col md={4}>
                          <Form.Group className="mb-3">
                            <Form.Label>Quantity *</Form.Label>
                            <Form.Control
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={material.quantity}
                              onChange={(e) => updateMaterialUsage(index, { 
                                quantity: parseFloat(e.target.value) || 0 
                              })}
                              required
                            />
                          </Form.Group>
                        </Col>
                        <Col md={4}>
                          <Form.Group className="mb-3">
                            <Form.Label>Unit of Measure *</Form.Label>
                            <Form.Control
                              type="text"
                              value={material.unitOfMeasure}
                              onChange={(e) => updateMaterialUsage(index, { 
                                unitOfMeasure: e.target.value 
                              })}
                              placeholder="e.g., m², pcs, kg"
                              required
                            />
                          </Form.Group>
                        </Col>
                        <Col md={4}>
                          <Form.Group className="mb-3">
                            <Form.Label>Actual Cost (DKK)</Form.Label>
                            <Form.Control
                              type="number"
                              step="0.01"
                              min="0"
                              value={material.actualCost || ''}
                              onChange={(e) => updateMaterialUsage(index, { 
                                actualCost: e.target.value || undefined 
                              })}
                              placeholder="0.00"
                            />
                          </Form.Group>
                        </Col>
                      </Row>

                      <Form.Group className="mb-0">
                        <Form.Label>Notes</Form.Label>
                        <Form.Control
                          as="textarea"
                          rows={2}
                          value={material.notes}
                          onChange={(e) => updateMaterialUsage(index, { 
                            notes: e.target.value 
                          })}
                          placeholder="Additional notes about this material..."
                        />
                      </Form.Group>
                    </div>
                  ))}
                </div>
              )}
            </Card.Body>
          </Card>
        </Modal.Body>

        <Modal.Footer>
          <Button variant="secondary" onClick={onHide} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={loading}>
            {loading ? (
              <>
                <Spinner animation="border" size="sm" className="me-2" />
                Creating...
              </>
            ) : (
              'Create QA Entry'
            )}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}